DOCKER_HUB=tranhuuphuoc22

# Immutable tag for this commit, e.g. <IMAGE_TAG>-a1b2c3d. The moving ${IMAGE_TAG} is what the VPS
# pulls; this one is kept so a bad release can be rolled back to a known commit.
IMAGE_TAG_COMMIT=${IMAGE_TAG}-${GIT_COMMIT_ID}

if [ "${PUSH_IMAGE:-true}" != "true" ]; then
    echo "PUSH_IMAGE=${PUSH_IMAGE}: image built, not pushed."
else
    docker tag ${IMAGE_NAME}:${IMAGE_TAG} ${DOCKER_HUB}/${IMAGE_NAME}:${IMAGE_TAG}
    docker tag ${IMAGE_NAME}:${IMAGE_TAG} ${DOCKER_HUB}/${IMAGE_NAME}:${IMAGE_TAG_COMMIT}
    docker tag ${IMAGE_NAME}:${IMAGE_TAG_LATEST} ${DOCKER_HUB}/${IMAGE_NAME}:${IMAGE_TAG_LATEST}

    docker push ${DOCKER_HUB}/${IMAGE_NAME}:${IMAGE_TAG_COMMIT}
    docker push ${DOCKER_HUB}/${IMAGE_NAME}:${IMAGE_TAG}
    #docker push ${DOCKER_HUB}/${IMAGE_NAME}:${IMAGE_TAG_LATEST}
fi
