<script module lang="ts">
  export type IconName = keyof typeof PATHS;

  const SHEET = ["M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z", "M14 3v5h5"];

  const PATHS = {
    archive: ["M4 4h16a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z", "M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4"],
    check: ["m5 12.5 4.5 4.5L19 7"],
    document: [...SHEET, "M9 13h6M9 17h4"],
    download: ["M12 4v11m-5-5 5 5 5-5M5 20h14"],
    image: ["M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", "M7.5 10a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0", "m4 18 5-4 3 2 4-4 5 5"],
    moon: ["M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"],
    sun: ["M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0", "M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5"],
  };
</script>

<script lang="ts">
  interface Props {
    name: IconName;
    /** Draws the lines when it appears, for something that was just done. */
    isDrawn?: boolean;
  }

  const { name, isDrawn = false }: Props = $props();
</script>

<svg class={{ isDrawn }} viewBox="0 0 24 24" aria-hidden="true">
  {#each PATHS[name] as path (path)}
    <path d={path} />
  {/each}
</svg>

<style>
  svg {
    flex: none;
    inline-size: 1.25rem;
    block-size: 1.25rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.75;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .isDrawn path {
    stroke-dasharray: 24;
    animation: draw 350ms var(--ease) backwards;
  }

  @keyframes draw {
    from {
      stroke-dashoffset: 24;
    }
  }
</style>
