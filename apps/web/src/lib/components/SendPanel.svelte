<script lang="ts">
  import { messageForFailure } from "../transfer/failureMessages";
  import { SendTransfer, type SendStage } from "../transfer/sendTransfer.svelte";
  import Button from "./Button.svelte";
  import Countdown from "./Countdown.svelte";
  import FileList from "./FileList.svelte";
  import FilePicker from "./FilePicker.svelte";
  import ProgressBar from "./ProgressBar.svelte";
  import QRCode from "./QRCode.svelte";

  interface Props {
    /** The most that one send can hold. */
    maxBytes?: number;
    /** Why nothing new can be sent, if it can't. A send that is running still shows. */
    blockedReason?: string;
    /** Called when a send is over, whichever way it went. */
    onend?: () => void;
  }

  const { maxBytes, blockedReason, onend }: Props = $props();

  let transfer = $state.raw<SendTransfer | null>(null);
  const stage = $derived(transfer?.stage ?? null);
  const isOver = $derived(stage?.name === "finished" || stage?.name === "failed");

  $effect(() => {
    if (isOver) onend?.();
  });

  const STATUS: Record<SendStage["name"], string> = {
    connecting: "Connecting",
    waiting: "Waiting for the other device",
    offered: "Waiting for an answer",
    sending: "Sending",
    finished: "Sent",
    failed: "Not sent",
  };
</script>

<section aria-label="Send">
  {#if transfer && stage}
    <h2 role="status">{STATUS[stage.name]}</h2>

    {#if stage.name === "waiting"}
      <p class="code">{stage.code}</p>
      <QRCode text="{location.origin}/#{stage.code}" label="QR code that opens the link" />
      <p>Expires in <Countdown endsAt={stage.expiresAt} /></p>
    {:else if stage.name === "sending"}
      <ProgressBar label="Sending" progress={stage.progress} />
    {:else if stage.name === "failed"}
      <p>{messageForFailure(stage.failure)}</p>
    {/if}

    <FileList files={transfer.files} hashes={transfer.hashes} />

    {#if isOver}
      <Button onclick={() => (transfer = null)}>Send another</Button>
    {:else}
      <Button onclick={() => transfer?.cancel()}>Cancel</Button>
    {/if}
  {:else}
    <h2>Send</h2>
    {#if blockedReason}
      <p>{blockedReason}</p>
    {:else}
      <FilePicker {maxBytes} onpick={files => (transfer = new SendTransfer(files))} />
    {/if}
  {/if}
</section>

<style>
  section {
    display: grid;
    gap: var(--space-medium);
    justify-items: start;
  }

  .code {
    font-size: var(--text-title);
    font-weight: 700;
    overflow-wrap: anywhere;
  }
</style>
