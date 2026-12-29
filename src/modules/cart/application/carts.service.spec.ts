import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import type { ProductVariantsService } from '../../products/application/product-variants.service';
import type { ProductVariant } from '../../products/entities/product-variant.entity';
import { ProductStatus } from '../../products/entities/product.entity';
import type { CartsRepository } from '../domain/carts.repository';
import type { CartItem } from '../entities/cart-item.entity';
import type { Cart } from '../entities/cart.entity';
import {
    AddToCartStatus,
    CartItemIssue,
    CartStatus,
    MAX_QUANTITY_PER_ITEM,
} from '../enums/cart.enum';
import { CartsService } from './carts.service';

// Spec chỉ cần `findOne` giả; module thật kéo theo uploads (R2), inventory, TypeORM
jest.mock('../../products/application/product-variants.service', () => ({
    ProductVariantsService: class {},
}));

const CART_ID = 'cart-1';
const user = (id: string) => ({ id }) as AuthenticatedUser;

function variant(overrides: Partial<ProductVariant> = {}): ProductVariant {
    return {
        id: 'v-1',
        productId: 'p-1',
        name: 'i5 / 16GB',
        sku: 'PC-I5',
        price: 1000,
        compareAtPrice: null,
        stock: 5,
        trackInventory: true,
        isActive: true,
        thumbnail: null,
        product: {
            name: 'PC',
            slug: 'pc',
            status: ProductStatus.ACTIVE,
            isPriceOnRequest: false,
            thumbnail: null,
        },
        ...overrides,
    } as ProductVariant;
}

/** Giỏ trong bộ nhớ: `saveItem` ghi vào đúng giỏ mà `findById` trả về, như DB thật. */
function setup(options: { variants?: ProductVariant[]; cart?: Partial<Cart> | null } = {}) {
    const variants = new Map((options.variants ?? [variant()]).map((item) => [item.id, item]));
    let cart: Cart | null =
        options.cart === null
            ? null
            : ({
                  id: CART_ID,
                  userId: null,
                  status: CartStatus.ACTIVE,
                  orderId: null,
                  items: [],
                  ...options.cart,
              } as Cart);
    let sequence = 0;

    const repository: CartsRepository = {
        create: (data) => ({ id: CART_ID, ...data }) as Cart,
        save: (saved) => Promise.resolve((cart = saved)),
        findById: (id) => Promise.resolve(cart && cart.id === id ? cart : null),
        createItem: (data) => ({ id: `item-${(sequence += 1)}`, ...data }) as CartItem,
        saveItem: (item) => {
            item.variant ??= variants.get(item.variantId) as ProductVariant;
            if (cart && !cart.items.includes(item)) cart.items.push(item);
            return Promise.resolve(item);
        },
        removeItem: (item) => {
            if (cart) cart.items = cart.items.filter((candidate) => candidate !== item);
            return Promise.resolve();
        },
        removeItemsByCartId: () => {
            if (cart) cart.items = [];
            return Promise.resolve();
        },
    };
    const variantsService = {
        findOne: (id: string) => {
            const found = variants.get(id);
            return found
                ? Promise.resolve(found)
                : Promise.reject(new NotFoundException(`Không tìm thấy biến thể với id ${id}`));
        },
    } as unknown as ProductVariantsService;

    const service = new CartsService(repository, variantsService);
    const add = (quantity: number, variantId = 'v-1', actor?: AuthenticatedUser) =>
        service.addItem(CART_ID, { variantId, quantity }, actor);
    return { service, add, currentCart: () => cart as Cart };
}

describe('CartsService.addItem', () => {
    it('thêm đủ số lượng yêu cầu và ghi giá lúc thêm', async () => {
        const { add, currentCart } = setup();

        const { cart, result } = await add(2);

        expect(result).toMatchObject({
            status: AddToCartStatus.ADDED,
            requested: 2,
            accepted: 2,
            quantityInCart: 2,
            availableStock: 5,
            issue: null,
        });
        expect(cart).toMatchObject({ itemCount: 2, subtotal: 2000, hasBlockingIssues: false });
        expect(currentCart().items[0].addedUnitPrice).toBe(1000);
    });

    it('cùng biến thể thì cộng dồn vào một dòng', async () => {
        const { add, currentCart } = setup();

        await add(2);
        const { result } = await add(1);

        expect(result).toMatchObject({ accepted: 1, quantityInCart: 3 });
        expect(currentCart().items).toHaveLength(1);
    });

    it('bấm thêm nhiều lần không vượt được tồn kho: lần cuối bị cắt bớt', async () => {
        const { add } = setup();

        await add(4);
        const { result } = await add(3);

        expect(result).toMatchObject({
            status: AddToCartStatus.ADJUSTED,
            issue: CartItemIssue.INSUFFICIENT_STOCK,
            accepted: 1,
            quantityInCart: 5,
        });
    });

    it('giỏ đã có đủ số còn lại thì từ chối, giỏ giữ nguyên', async () => {
        const { add, currentCart } = setup();

        await add(5);
        const { result } = await add(1);

        expect(result).toMatchObject({
            status: AddToCartStatus.REJECTED,
            issue: CartItemIssue.INSUFFICIENT_STOCK,
            accepted: 0,
            quantityInCart: 5,
        });
        expect(currentCart().items[0].quantity).toBe(5);
    });

    it.each([
        ['hết hàng', variant({ stock: 0 }), CartItemIssue.OUT_OF_STOCK],
        ['biến thể đang tắt', variant({ isActive: false }), CartItemIssue.VARIANT_INACTIVE],
        [
            'sản phẩm nháp',
            variant({ product: { status: ProductStatus.DRAFT } as never }),
            CartItemIssue.PRODUCT_UNAVAILABLE,
        ],
        [
            'sản phẩm đã lưu trữ',
            variant({ product: { status: ProductStatus.ARCHIVED } as never }),
            CartItemIssue.PRODUCT_UNAVAILABLE,
        ],
        [
            'sản phẩm giá thương lượng',
            variant({
                product: { status: ProductStatus.ACTIVE, isPriceOnRequest: true } as never,
            }),
            CartItemIssue.PRODUCT_UNAVAILABLE,
        ],
        [
            'biến thể mồ côi (sản phẩm đã xoá mềm)',
            variant({ product: null as never }),
            CartItemIssue.PRODUCT_UNAVAILABLE,
        ],
    ])('%s thì từ chối, không ghi gì vào giỏ', async (_label, target, issue) => {
        const { add, currentCart } = setup({ variants: [target] });

        const { result } = await add(1);

        expect(result).toMatchObject({ status: AddToCartStatus.REJECTED, issue, accepted: 0 });
        expect(currentCart().items).toEqual([]);
    });

    it('sản phẩm ở trạng thái out_of_stock vẫn thêm được nếu biến thể còn hàng', async () => {
        const target = variant({
            product: { status: ProductStatus.OUT_OF_STOCK, isPriceOnRequest: false } as never,
        });
        const { add } = setup({ variants: [target] });

        await expect(add(1)).resolves.toMatchObject({
            result: { status: AddToCartStatus.ADDED },
        });
    });

    it('biến thể không theo dõi kho: không giới hạn theo tồn, chỉ theo trần mỗi dòng', async () => {
        const { add } = setup({ variants: [variant({ stock: 0, trackInventory: false })] });

        const { result } = await add(MAX_QUANTITY_PER_ITEM + 1);

        expect(result).toMatchObject({
            status: AddToCartStatus.ADJUSTED,
            issue: CartItemIssue.MAX_QUANTITY_EXCEEDED,
            accepted: MAX_QUANTITY_PER_ITEM,
            availableStock: null,
        });
    });

    it('biến thể không tồn tại thì 404', async () => {
        const { add } = setup();

        await expect(add(1, 'missing')).rejects.toBeInstanceOf(NotFoundException);
    });
});

describe('CartsService.updateItem', () => {
    it('đặt số lượng tuyệt đối, cắt theo tồn kho', async () => {
        const { service, add, currentCart } = setup();
        await add(1);
        const itemId = currentCart().items[0].id;

        const exact = await service.updateItem(CART_ID, itemId, { quantity: 4 });
        expect(exact.result).toMatchObject({ status: AddToCartStatus.ADDED, quantityInCart: 4 });

        const clipped = await service.updateItem(CART_ID, itemId, { quantity: 9 });
        expect(clipped.result).toMatchObject({
            status: AddToCartStatus.ADJUSTED,
            issue: CartItemIssue.INSUFFICIENT_STOCK,
            quantityInCart: 5,
        });
    });

    it('hàng vừa hết thì từ chối và giữ nguyên số lượng cũ', async () => {
        const target = variant();
        const { service, add, currentCart } = setup({ variants: [target] });
        await add(2);
        target.stock = 0;

        const { result } = await service.updateItem(CART_ID, currentCart().items[0].id, {
            quantity: 3,
        });

        expect(result).toMatchObject({
            status: AddToCartStatus.REJECTED,
            issue: CartItemIssue.OUT_OF_STOCK,
            quantityInCart: 2,
        });
        expect(currentCart().items[0].quantity).toBe(2);
    });

    it('dòng không thuộc giỏ thì 404', async () => {
        const { service } = setup();

        await expect(
            service.updateItem(CART_ID, 'missing', { quantity: 1 }),
        ).rejects.toBeInstanceOf(NotFoundException);
    });
});

describe('CartsService: xem giỏ, xoá dòng', () => {
    it('giá đổi sau khi thêm thì cảnh báo nhưng không chặn đặt hàng, tiền tính theo giá mới', async () => {
        const target = variant();
        const { service, add } = setup({ variants: [target] });
        await add(2);
        target.price = 1200;

        const cart = await service.findOne(CART_ID);

        expect(cart).toMatchObject({ subtotal: 2400, hasBlockingIssues: false });
        expect(cart.items[0]).toMatchObject({
            unitPrice: 1200,
            addedUnitPrice: 1000,
            priceChanged: true,
            issues: [CartItemIssue.PRICE_CHANGED],
        });
    });

    it('tồn kho tụt dưới số trong giỏ thì giỏ có vấn đề chặn đặt hàng', async () => {
        const target = variant();
        const { service, add } = setup({ variants: [target] });
        await add(3);
        target.stock = 1;

        await expect(service.findOne(CART_ID)).resolves.toMatchObject({
            hasBlockingIssues: true,
            items: [{ isAvailable: false, issues: [CartItemIssue.INSUFFICIENT_STOCK] }],
        });
    });

    it('xoá một dòng và xoá cả giỏ', async () => {
        const { service, add, currentCart } = setup({
            variants: [variant(), variant({ id: 'v-2', sku: 'PC-I7' })],
        });
        await add(1);
        await add(1, 'v-2');

        const afterRemove = await service.removeItem(CART_ID, currentCart().items[0].id);
        expect(afterRemove.items.map((item) => item.variantId)).toEqual(['v-2']);

        await expect(service.clear(CART_ID)).resolves.toMatchObject({ itemCount: 0, items: [] });
    });
});

describe('CartsService: quyền truy cập giỏ', () => {
    it('giỏ của khách vãng lai thì ai cầm cartId cũng mở được', async () => {
        const { service } = setup();

        await expect(service.loadAccessibleCart(CART_ID)).resolves.toMatchObject({ id: CART_ID });
        await expect(service.loadAccessibleCart(CART_ID, user('u-1'))).resolves.toBeDefined();
    });

    it('giỏ đã gắn tài khoản thì chỉ chính chủ mở được', async () => {
        const { service } = setup({ cart: { userId: 'u-1' } });

        await expect(service.loadAccessibleCart(CART_ID, user('u-1'))).resolves.toBeDefined();
        await expect(service.loadAccessibleCart(CART_ID, user('u-2'))).rejects.toBeInstanceOf(
            ForbiddenException,
        );
        await expect(service.loadAccessibleCart(CART_ID)).rejects.toBeInstanceOf(
            ForbiddenException,
        );
    });

    it.each([
        ['giỏ không tồn tại', null],
        ['giỏ đã đặt hàng', { status: CartStatus.CONVERTED }],
    ])('%s thì 404', async (_label, cart) => {
        const { service } = setup({ cart });

        await expect(service.loadAccessibleCart(CART_ID)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('tạo giỏ khi đã đăng nhập thì gắn luôn chủ sở hữu', async () => {
        const { service, currentCart } = setup({ cart: null });

        await service.create(user('u-1'));

        expect(currentCart()).toMatchObject({ userId: 'u-1', status: CartStatus.ACTIVE });
    });
});

describe('CartsService.markConvertedIfActive', () => {
    it('đóng giỏ đang mở và ghi đơn tạo ra từ nó', async () => {
        const { service, currentCart } = setup();

        await service.markConvertedIfActive(CART_ID, 'order-1');

        expect(currentCart()).toMatchObject({ status: CartStatus.CONVERTED, orderId: 'order-1' });
    });

    it('giỏ đã đóng vì đơn khác thì không ghi đè', async () => {
        const { service, currentCart } = setup({
            cart: { status: CartStatus.CONVERTED, orderId: 'order-1' },
        });

        await service.markConvertedIfActive(CART_ID, 'order-2');

        expect(currentCart().orderId).toBe('order-1');
    });

    it('giỏ đã bị xoá thì bỏ qua, không ném lỗi', async () => {
        const { service } = setup({ cart: null });

        await expect(service.markConvertedIfActive(CART_ID, 'order-1')).resolves.toBeUndefined();
    });
});
