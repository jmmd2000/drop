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
    inline-size: 12rem;
    /* Lines the squares up with the text. The clear border blends into the page. */
    margin: -1.125rem;
    shape-rendering: crispEdges;
  }

  /* Always dark on light, because some scanners can't read the opposite. */
  rect {
    fill: #ffffff;
  }

  path {
    fill: #000000;
  }
</style>
