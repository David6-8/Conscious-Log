# Original video source

GitHub's connected upload interface limits the size of a single uploaded object. The original 22,701,011-byte MP4 is preserved here as 31 ordered binary parts.

Run the following command from the repository root to reconstruct the exact original file:

```bash
bash scripts/restore-source-video.sh
```

The script verifies SHA-256 `6002abfc97ecbecacf81d76083608f602a5f425ac359d5e78219b0238c1dca37` before replacing the smaller immediately playable copy in `public/`.

