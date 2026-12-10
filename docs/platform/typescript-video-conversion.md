# Example: video conversion (TypeScript)

This program uses the [TypeScript SDK](/docs/platform/typescript-sdk) to create a VM, install ffmpeg, transcode a video and stream the result back without writing it to the guest's disk.

The source is also in [`examples/ffmpeg/`](https://github.com/slicervm/sdk-ts/tree/master/examples/ffmpeg) in the SDK repository.

It uses:

- `wait: 'agent'`, so the VM is ready when `create()` returns
- `vm.fs.writeFile()` to upload the input
- `vm.execBuffered({ stdio: 'base64' })` to get binary output as a `Buffer`
- a `finally` block to delete the VM

## Daemon

```bash
dicer new sbox --count 0 --graceful-shutdown=false > sbox.yaml
sudo dicer up sbox.yaml
```

In another terminal:

```bash
export SLICER_URL=http://127.0.0.1:8080
export SLICER_TOKEN=$(sudo cat /var/lib/dicer/auth/token)
```

## Install the SDK

```bash
mkdir video-convert && cd video-convert
npm init -y
npm install @slicervm/sdk
npm install -D tsx typescript @types/node
```

## Get an input video

Any video file works. To generate a 3-second test pattern with ffmpeg on the host:

```bash
ffmpeg -f lavfi -i testsrc=duration=3:size=640x480:rate=24 \
       -c:v libx264 -pix_fmt yuv420p input.mkv
```

## The program

```ts
// convert.ts
import fs from 'node:fs/promises';
import path from 'node:path';
import { SlicerClient, GiB, type VM } from '@slicervm/sdk';

const HOST_GROUP = process.env.SLICER_HOST_GROUP ?? 'sbox';

async function main() {
  const [inputPath, outputPath] = process.argv.slice(2);
  if (!inputPath || !outputPath) {
    console.error('usage: convert.ts <input> <output>');
    process.exit(2);
  }

  const inputBytes = await fs.readFile(inputPath);
  console.log(`→ input ${path.basename(inputPath)} (${inputBytes.length} bytes)`);

  const client = SlicerClient.fromEnv();

  const vm: VM = await client.vms.create(
    HOST_GROUP,
    { cpus: 2, ramBytes: GiB(2), tags: ['ffmpeg-example'] },
    { wait: 'agent', waitTimeoutSec: 120 },
  );
  console.log(`→ VM ${vm.hostname} ready`);

  try {
    console.log('→ installing ffmpeg…');
    const install = await vm.execBuffered({
      command: '/bin/sh',
      args: ['-c',
        'apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ffmpeg'],
      uid: 0,
      gid: 0,
    });
    if (install.exitCode !== 0) {
      throw new Error(`apt install failed: ${install.stderr}`);
    }

    console.log('→ uploading source…');
    await vm.fs.writeFile('/tmp/input', inputBytes);

    console.log('→ transcoding (H.264/AAC, 720p cap)…');
    const result = await vm.execBuffered({
      command: 'ffmpeg',
      args: [
        '-hide_banner', '-loglevel', 'error',
        '-i', '/tmp/input',
        '-vf', 'scale=-2:720',
        '-c:v', 'libx264', '-preset', 'medium', '-crf', '23',
        '-c:a', 'aac',
        '-movflags', '+frag_keyframe+empty_moov',
        '-f', 'mp4', 'pipe:1',
      ],
      stdio: 'base64', // ← binary-safe wire; result.stdout is a Buffer
    });

    if (result.exitCode !== 0) {
      throw new Error(`ffmpeg failed: ${result.stderr.toString('utf8')}`);
    }

    await fs.writeFile(outputPath, result.stdout);
    console.log(`→ wrote ${outputPath} (${result.stdout.length} bytes)`);
  } finally {
    await vm.delete().catch(() => {});
  }
}

main().catch((err) => {
  console.error('error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
```

Run it:

```bash
npx tsx convert.ts input.mkv output.mp4
```

Expected:

```
→ input input.mkv (22636 bytes)
→ VM sbox-1 ready
→ installing ffmpeg…
→ uploading source…
→ transcoding (H.264/AAC, 720p cap)…
→ wrote output.mp4 (43121 bytes)
```

Verify the result with `ffprobe output.mp4` - it should report H.264 at 720p.

## Binary output

By default exec output is sent as text in JSON strings, which cannot carry arbitrary bytes. With `stdio: 'base64'` the daemon base64-encodes stdout and stderr, and the SDK decodes them into `Buffer` values. Without it, the MP4 would have to be written to a file in the VM and fetched with `vm.fs.readFile`.

## Faster runs

Most of the time goes into installing ffmpeg. To skip it:

* [build a custom image](/docs/platform/custom-images) with ffmpeg installed, or
* install it once in a persistent VM, commit it and [fork](/docs/platform/forking) the commit for each job.

## See also

* [TypeScript SDK](/docs/platform/typescript-sdk)
* [Video conversion (Go)](/docs/platform/video-conversion)
