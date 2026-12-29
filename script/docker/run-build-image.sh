# Stop at the first failing command, so a failed build is never tagged or pushed.
set -e

git checkout package.json

source script/docker/init-images.sh

DOCKER_FILE=Dockerfile

# Image: ${REGISTRY}/${IMAGE_NAME}:${IMAGE_TAG}, e.g. ghcr.io/d-techjp/d-computer-service:1.0 (a package of the d-techjp org).
REGISTRY=ghcr.io/d-techjp

IMAGE_NAME=d-computer-service

IMAGE_TAG=1.0

# Links the GHCR package to this repo, so the repo's workflows get access to it (push and pull).
IMAGE_SOURCE=${GITHUB_SERVER_URL:-https://github.com}/${GITHUB_REPOSITORY:-d-techjp/d-computer-service}

if [ -f .env ]; then
    echo "Found .env file, passing to build process..."
fi

source script/docker/build-images.sh
source script/docker/upload-images.sh
