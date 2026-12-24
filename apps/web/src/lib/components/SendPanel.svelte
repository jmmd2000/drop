<script lang="ts">
  import { SendTransfer, type SendStage } from "../transfer/sendTransfer.svelte";
  import Button from "./Button.svelte";
  import ProgressBar from "./ProgressBar.svelte";

  let transfer = $state.raw<SendTransfer | null>(null);
  const stage = $derived(transfer?.stage ?? null);

  const STATUS: Record<SendStage["name"], string> = {
    connecting: "Connecting",
    waiting: "Waiting for the other device",
    offered: "Waiting for an answer",
    sending: "Sending",
    finished: "Sent",
    failed: "Not sent",
  };

  function start(event: Event & { currentTarget: HTMLInputElement }): void {
    const files = Array.from(event.currentTarget.files ?? []);
    if (files.length > 0) transfer = new SendTransfer(files);
  }
</script>

<section>
  <h2>Send</h2>
  {#if stage}
    <p role="status">{STATUS[stage.name]}</p>
    {#if stage.name === "waiting"}
      <p class="code">{stage.code}</p>
    {:else if stage.name === "sending"}
      <ProgressBar label="Sending" progress={stage.progress} />
    {:else if stage.name === "failed"}
      <p>{stage.failure.message}</p>
    {/if}
    {#if stage.name !== "finished" && stage.name !== "failed"}
      <Button onclick={() => transfer?.cancel()}>Cancel</Button>
    {/if}
  {:else}
    <label>
      Files
      <input type="file" multiple onchange={start} />
    </label>
  {/if}
</section>

<style>
  section {
    display: grid;
    gap: var(--space-medium);
    justify-items: start;
  }

  section > :global(.progress) {
    inline-size: 100%;
  }

  .code {
    font-size: var(--text-title);
    font-weight: 700;
  }
</style>
