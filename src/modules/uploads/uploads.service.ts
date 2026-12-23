import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable } from '@nestjs/common';
import { MIME_TO_EXTENSION, type UploadFolder } from './constants/upload.constants';
import { detectImageType } from './image-signature';
import type { UploadImageResponseDto } from './dto/upload-image-response.dto';
import { R2StorageService } from './r2-storage.service';

@Injectable()
export class UploadsService {
    constructor(private readonly r2StorageService: R2StorageService) {}

    async uploadImage(
        file: Express.Multer.File | undefined,
        folder: UploadFolder,
    ): Promise<UploadImageResponseDto> {
        if (!file) throw new BadRequestException('Vui lòng chọn ảnh cần tải lên');

        // Tin nội dung file, không tin `file.mimetype` do bên gửi khai — xem `detectImageType`
        const mimeType = detectImageType(file.buffer);
        if (!mimeType) {
            throw new BadRequestException(
                `"${file.originalname}" không phải ảnh JPEG, PNG, WebP hoặc GIF hợp lệ`,
            );
        }

        const key = `${folder}/${randomUUID()}${MIME_TO_EXTENSION[mimeType]}`;
        const { url } = await this.r2StorageService.upload(key, file.buffer, mimeType);

        return {
            url,
            key,
            originalName: file.originalname,
            mimeType,
            size: file.size,
        };
    }

    async uploadImages(
        files: Express.Multer.File[] | undefined,
        folder: UploadFolder,
    ): Promise<UploadImageResponseDto[]> {
        if (!files || files.length === 0) {
            throw new BadRequestException('Vui lòng chọn ít nhất 1 ảnh cần tải lên');
        }

        return Promise.all(files.map((file) => this.uploadImage(file, folder)));
    }
}
