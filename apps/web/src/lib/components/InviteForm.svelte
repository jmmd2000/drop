<script lang="ts">
  import { createInvite } from "../api";
  import Button from "./Button.svelte";
  import NumberField from "./NumberField.svelte";
  import TextField from "./TextField.svelte";

  interface Props {
    /** Gets the link of the new invite. */
    oncreate: (link: string) => void;
  }

  const { oncreate }: Props = $props();

  let label = $state("");
  let maxSends = $state(3);
  let days = $state(7);
  let maxGiBPerSend = $state(5);
  let hasFailed = $state(false);

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const result = await createInvite({ label, maxSends, days, maxGiBPerSend });
    hasFailed = !result.ok;
    if (result.ok) {
      label = "";
      oncreate(result.data);
    }
  }
</script>

<form onsubmit={submit}>
  <TextField label="Name" bind:value={label} required maxlength={100} autocomplete="off" />
  <div class="limits">
    <NumberField label="Sends" bind:value={maxSends} min={1} max={100} />
    <NumberField label="Time" bind:value={days} min={1} max={90} unit="days" />
    <NumberField label="Size" bind:value={maxGiBPerSend} min={1} max={20} unit="GiB a send" />
  </div>
  <Button type="submit">Create</Button>
  {#if hasFailed}
    <p role="alert">The invite wasn't made. Try again.</p>
  {/if}
</form>

<style>
  form {
    display: grid;
    gap: var(--space-medium);
    max-inline-size: 34rem;
    margin-block-start: auto;
    padding-block-start: var(--space-large);
  }

  .limits {
    display: grid;
    gap: var(--space-medium);

    @media (width >= 40rem) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  form > :global(button) {
    justify-self: start;
  }
</style>
