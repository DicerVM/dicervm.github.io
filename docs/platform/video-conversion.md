# Example: video conversion (Go)

This program uses the [Go SDK](/docs/platform/go-sdk) to create a VM, install ffmpeg, copy a video in, convert it and copy the result out. The VM is deleted when the program exits.

## Daemon

```bash
dicer new sdk --count 0 --graceful-shutdown=false > sdk.yaml
sudo dicer up sdk.yaml
```

In another terminal:

```bash
export SLICER_URL=http://127.0.0.1:8080
export SLICER_TOKEN=$(sudo cat /var/lib/dicer/auth/token)
```

## The program

```go
package main

import (
	"context"
	"fmt"
	"log"
	"time"

	sdk "github.com/slicervm/sdk"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	client, err := sdk.NewSlicerClientFromEnv()
	if err != nil {
		return err
	}
	ctx := context.Background()

	node, err := client.CreateVMWithOptions(ctx, "sdk",
		sdk.SlicerCreateNodeRequest{CPUs: 2, RamBytes: sdk.GiB(4)},
		sdk.SlicerCreateNodeOptions{Wait: sdk.SlicerCreateNodeWaitAgent, Timeout: 2 * time.Minute})
	if err != nil {
		return fmt.Errorf("create VM: %w", err)
	}
	log.Printf("created VM %s", node.Hostname)

	defer func() {
		log.Printf("deleting VM %s", node.Hostname)
		client.DeleteVM(context.Background(), "sdk", node.Hostname)
	}()

	// UID 0 (the zero value) runs as root.
	install, err := client.ExecBuffered(ctx, node.Hostname, sdk.SlicerExecRequest{
		Command: "apt-get update -qy && DEBIAN_FRONTEND=noninteractive apt-get install -qy ffmpeg",
		Shell:   "/bin/bash",
	})
	if err != nil {
		return fmt.Errorf("install ffmpeg: %w", err)
	}
	if install.ExitCode != 0 {
		return fmt.Errorf("install ffmpeg: %s", install.Stderr)
	}

	if err := client.CpToVM(ctx, node.Hostname,
		"./input.mkv", "/home/ubuntu/input.mkv",
		1000, 1000, "0644", "binary"); err != nil {
		return fmt.Errorf("copy input: %w", err)
	}

	convert, err := client.Exec(ctx, node.Hostname, sdk.SlicerExecRequest{
		Cwd:     "/home/ubuntu",
		Command: "ffmpeg -i input.mkv -vf scale=-2:720 -c:v libx264 -preset medium -crf 23 -c:a aac output.mp4",
		Shell:   "/bin/bash",
		UID:     1000,
		GID:     1000,
	})
	if err != nil {
		return fmt.Errorf("start ffmpeg: %w", err)
	}
	for res := range convert {
		if res.Error != "" {
			return fmt.Errorf("ffmpeg: %s", res.Error)
		}
		if res.Stderr != "" {
			log.Printf("[ffmpeg] %s", res.Stderr)
		}
	}

	if err := client.CpFromVM(ctx, node.Hostname,
		"/home/ubuntu/output.mp4", "./output.mp4",
		"0644", "binary"); err != nil {
		return fmt.Errorf("copy output: %w", err)
	}

	log.Println("wrote output.mp4")
	return nil
}
```

Run it with a video named `input.mkv` in the current directory:

```bash
go mod init video-convert
go get github.com/slicervm/sdk@latest
go run .
```

Most of the time goes into installing ffmpeg. A [custom image](/docs/platform/custom-images) with ffmpeg installed, or a [fork](/docs/platform/forking) of a prepared VM, skips that step.

## See also

* [Video conversion (TypeScript)](/docs/platform/typescript-video-conversion)
* [Go SDK](/docs/platform/go-sdk)
