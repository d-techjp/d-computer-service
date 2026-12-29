echo "Build ${DOCKER_FILE} -> ${IMAGE_NAME}:${IMAGE_TAG} and ${IMAGE_NAME}:${IMAGE_TAG_LATEST}."

docker build -f ${DOCKER_FILE} \
    --platform=linux/amd64 \
    --label "org.opencontainers.image.source=${IMAGE_SOURCE}" \
    -t ${IMAGE_NAME}:${IMAGE_TAG} \
    -t ${IMAGE_NAME}:${IMAGE_TAG_LATEST} \
    . \
    # --no-cache \
