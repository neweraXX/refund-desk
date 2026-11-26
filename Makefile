IMAGE ?= refund-desk-anchor:1.0.2
NET ?= 0
DOCKER_RUN = docker run --rm --init --platform linux/amd64 --cap-drop ALL --security-opt no-new-privileges --memory 4g -u $(shell id -u):$(shell id -g) -e HOME=/tmp -v $(CURDIR):/work -w /work --network $(if $(filter 1,$(NET)),bridge,none) $(IMAGE)
NODE_DOCKER_RUN = docker run --rm --init --cap-drop ALL --security-opt no-new-privileges --memory 4g -u $(shell id -u):$(shell id -g) -e HOME=/tmp -v $(CURDIR):/work -w /work --network $(if $(filter 1,$(NET)),bridge,none) node:22-bookworm-slim

.PHONY: doctor build test-program image web-install web-dev seed-devnet test-sdk test-web web-typecheck web-build format format-check

doctor:
	$(DOCKER_RUN) bash scripts/in-container/doctor.sh

build:
	$(DOCKER_RUN) bash scripts/in-container/build.sh

test-program:
	$(DOCKER_RUN) bash scripts/in-container/test-program.sh

image:
	docker build --platform linux/amd64 -f docker/anchor.Dockerfile -t $(IMAGE) .

web-install:
	$(NODE_DOCKER_RUN) npm ci

web-dev:
	# dev server cần network bridge để publish cổng; chỉ mở trên 127.0.0.1
	docker run --rm --init --cap-drop ALL --security-opt no-new-privileges --memory 4g -u $(shell id -u):$(shell id -g) -e HOME=/tmp -v $(CURDIR):/work -w /work --network bridge -p 127.0.0.1:5173:5173 node:22-bookworm-slim npm --workspace @refund-desk/web run dev -- --host 0.0.0.0

seed-devnet:
	$(NODE_DOCKER_RUN) npx tsx scripts/seed-devnet.ts

test-sdk:
	$(NODE_DOCKER_RUN) npm run test-sdk

test-web:
	$(NODE_DOCKER_RUN) npm run test-web

web-typecheck:
	$(NODE_DOCKER_RUN) npm run typecheck

web-build:
	$(NODE_DOCKER_RUN) npm run build

format:
	$(NODE_DOCKER_RUN) npm run format

format-check:
	$(NODE_DOCKER_RUN) npm run format:check
