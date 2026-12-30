<script lang="ts">
  import { createPreview, isPhoto } from "../transfer/photoPreview";
  import Icon, { type IconName } from "./Icon.svelte";

  interface Props {
    name: string;
    /** The file itself, once this device has it. */
    file?: File;
  }

  const { name, file }: Props = $props();

  let canvas = $state<HTMLCanvasElement>();
  let hasPreview = $state(false);

  const icon = $derived.by((): IconName => {
    if (isPhoto(name) || name.toLowerCase().endsWith(".svg")) return "image";
    if (/\.(7z|gz|rar|tar|tgz|zip)$/i.test(name)) return "archive";
    return "document";
  });

  /** Draws the photo, instead of giving its address to an image, because the security policy blocks addresses made by the page. */
  $effect(() => {
    if (!file || !canvas || !isPhoto(name)) return;
    const target = canvas;
    void createPreview(file).then(preview => {
      if (!preview) return;
      target.width = preview.width;
      target.height = preview.height;
      target.getContext("2d")?.drawImage(preview, 0, 0);
      preview.close();
      hasPreview = true;
    });
  });
</script>

<span>
  {#if !hasPreview}
    <Icon name={icon} />
  {/if}
  <canvas bind:this={canvas} hidden={!hasPreview} aria-hidden="true"></canvas>
</span>

<style>
  span {
    display: grid;
    place-content: center;
    overflow: hidden;
    inline-size: 2.75rem;
    block-size: 2.75rem;
    border-radius: 8px;
    background: var(--colour-surface);
    color: var(--colour-text-quiet);
  }

  canvas {
    inline-size: 2.75rem;
    block-size: 2.75rem;
  }
</style>
