<script lang="ts">
  import CopyButton from "./CopyButton.svelte";
  import Countdown from "./Countdown.svelte";
  import QRCode from "./QRCode.svelte";

  interface Props {
    code: string;
    /** In milliseconds since 1970. */
    expiresAt: number;
    /** Leaves out the link and its QR code. Those can open a new tab, and this code is for a page that is open already. */
    isForTyping?: boolean;
  }

  const { code, expiresAt, isForTyping = false }: Props = $props();

  const link = $derived(`${location.origin}/#${code}`);
</script>

<p class="code">{code}</p>
{#if isForTyping}
  <p class="expiry">Expires in <Countdown endsAt={expiresAt} /></p>
{:else}
  <div class="share">
    <QRCode text={link} label="QR code that opens the link" />
    <div>
      <p>Expires in <Countdown endsAt={expiresAt} /></p>
      <CopyButton text={link} label="Copy link" />
    </div>
  </div>
{/if}

<style>
  .code {
    margin-block-start: var(--space-small);
    font-size: var(--text-code);
    font-weight: 600;
    line-height: 1.05;
    letter-spacing: -0.04em;
    overflow-wrap: anywhere;
  }

  .expiry {
    margin-block-start: 1.25rem;
  }

  .share {
    display: flex;
    align-items: flex-end;
    gap: var(--space-medium);
    margin-block-start: 1.25rem;

    & > div {
      display: grid;
      justify-items: start;
      gap: 0.875rem;
    }

    @media (width >= 56rem) {
      gap: var(--space-large);
      margin-block-start: auto;

      /* Leaves room for Cancel. */
      & > div {
        padding-block-end: calc(var(--control-height) + 0.625rem);
      }
    }
  }
</style>
