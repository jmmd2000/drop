<script lang="ts">
  import { encode } from "uqr";

  interface Props {
    /** What a phone's camera reads. */
    text: string;
    label: string;
  }

  const { text, label }: Props = $props();

  /** Scanners need a clear border of four squares. */
  const code = $derived(encode(text, { ecc: "M", border: 4 }));
  const darkSquares = $derived(code.data.flatMap((row, y) => row.flatMap((isDark, x) => (isDark ? [`M${x} ${y}h1v1h-1z`] : []))).join(""));
</script>

<svg viewBox="0 0 {code.size} {code.size}" role="img" aria-label={label}>
  <rect width="100%" height="100%" />
  <path d={darkSquares} />
</svg>

<style>
  svg {
    flex: none;
    inline-size: 10.5rem;
    border-radius: 14px;
    shape-rendering: crispEdges;

    @media (width >= 56rem) {
      inline-size: 14.5rem;
    }
  }

  /* Always dark on light, because some scanners can't read the opposite. */
  rect {
    fill: #ffffff;
  }

  path {
    fill: #000000;
  }
</style>
