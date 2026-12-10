# Publish your own images

This GitHub Actions workflow builds a [derived image](/docs/platform/custom-images) and pushes it to GHCR.

## Workflow

`.github/workflows/publish-image.yaml`:

```yaml
name: publish-image

on:
  push:
    branches:
      - main
    paths:
      - "Dockerfile"
      - ".github/workflows/publish-image.yaml"

permissions:
  packages: write
  contents: read

jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: docker/setup-buildx-action@v3

      - uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - uses: docker/build-push-action@v6
        with:
          context: .
          platforms: linux/amd64
          push: true
          tags: |
            ghcr.io/${{ github.repository_owner }}/dicer-custom:x86_64-latest
```

The images are not multi-arch. For arm64, add a job on an arm64 runner (`ubuntu-24.04-arm`) with `platforms: linux/arm64`, `FROM ghcr.io/dicervm/dicer-systemd:6.1-aarch64-latest` and its own tag, such as `aarch64-latest`.

Then point the config at it:

```yaml
config:
  image: ghcr.io/your-org/dicer-custom:x86_64-latest
```

GHCR packages are private by default. The daemon pulls without credentials, so make the package public in its GitHub settings.

## See also

* [Build a custom image](/docs/platform/custom-images)
* [Images for microVMs](/docs/reference/images)
