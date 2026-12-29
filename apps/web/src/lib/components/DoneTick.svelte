<script lang="ts"></script>

<svg viewBox="0 0 36 36" aria-hidden="true">
  <circle cx="18" cy="18" r="18" />
  <path d="m11.5 18.5 4.5 4.5 8.5-10" />
</svg>

<style>
  svg {
    flex: none;
    inline-size: 2.25rem;
    block-size: 2.25rem;
    fill: var(--colour-action);
    animation: appear 300ms var(--ease);
  }

  path {
    fill: none;
    stroke: var(--colour-on-action);
    stroke-width: 2.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-dasharray: 20;
    animation: draw 400ms 120ms var(--ease) backwards;
  }

  @keyframes appear {
    from {
      opacity: 0;
      transform: scale(0.8);
    }
  }

  @keyframes draw {
    from {
      stroke-dashoffset: 20;
    }
  }
</style>
