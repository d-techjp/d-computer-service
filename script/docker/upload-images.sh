# REGISTRY, IMAGE_NAME and IMAGE_TAG come from run-build-image.sh, GIT_COMMIT_ID from init-images.sh.

# Immutable tag for this commit, e.g. <IMAGE_TAG>-a1b2c3d. The moving ${IMAGE_TAG} is what the VPS
# pulls; this one is kept so a bad release can be rolled back to a known commit.
IMAGE_TAG_COMMIT=${IMAGE_TAG}-${GIT_COMMIT_ID}

if [ "${PUSH_IMAGE:-true}" != "true" ]; then
    echo "PUSH_IMAGE=${PUSH_IMAGE}: image built, not pushed."
else
    docker tag ${IMAGE_NAME}:${IMAGE_TAG} ${REGISTRY}/${IMAGE_NAME}:${IMAGE_TAG}
    docker tag ${IMAGE_NAME}:${IMAGE_TAG} ${REGISTRY}/${IMAGE_NAME}:${IMAGE_TAG_COMMIT}

    # --platform: push a plain single-platform manifest, not the image index Docker's containerd store
    # keeps locally. GHCR reads org.opencontainers.image.source from that manifest's config to link the
    # package to its repo, which the workflow's GITHUB_TOKEN needs to create and push the package.
    docker push --platform linux/amd64 ${REGISTRY}/${IMAGE_NAME}:${IMAGE_TAG_COMMIT}
    docker push --platform linux/amd64 ${REGISTRY}/${IMAGE_NAME}:${IMAGE_TAG}
fi
