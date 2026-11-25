IMAGE ?= refund-desk-anchor:1.0.2
NET ?= 0
DOCKER_RUN = docker run --rm --init --platform linux/amd64 --cap-drop ALL --security-opt no-new-privileges --memory 4g -u $(shell id -u):$(shell id -g) -e HOME=/tmp -v $(CURDIR):/work -w /work --network $(if $(filter 1,$(NET)),bridge,none) $(IMAGE)

.PHONY: doctor build test-program image

doctor:
	$(DOCKER_RUN) bash scripts/in-container/doctor.sh

build:
	$(DOCKER_RUN) bash scripts/in-container/build.sh

test-program:
	$(DOCKER_RUN) bash scripts/in-container/test-program.sh

image:
	docker build --platform linux/amd64 -f docker/anchor.Dockerfile -t $(IMAGE) .
