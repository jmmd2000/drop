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
  <div class="fields">
    <TextField label="Name" bind:value={label} required maxlength={100} autocomplete="off" isSmall />
    <NumberField label="Sends" bind:value={maxSends} min={1} max={100} />
    <NumberField label="Time" bind:value={days} min={1} max={90} unit="days" />
    <NumberField label="Size" bind:value={maxGiBPerSend} min={1} max={20} unit="GiB" />
    <Button type="submit">Create</Button>
  </div>
  {#if hasFailed}
    <p role="alert">The invite wasn't made. Try again.</p>
  {/if}
</form>

<style>
  form {
    container-type: inline-size;
  }

  .fields {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.75rem;
    align-items: end;
  }

  .fields > :global(:first-child) {
    grid-column: 1 / -1;
  }

  .fields > :global(button) {
    grid-column: 1 / -1;
    justify-self: start;
  }

  @container (width >= 38rem) {
    .fields {
      grid-template-columns: minmax(0, 1fr) 5.25rem 7.625rem 7.625rem auto;
    }

    .fields > :global(:first-child),
    .fields > :global(button) {
      grid-column: auto;
    }
  }

  p {
    margin-block-start: var(--space-small);
    color: var(--colour-error);
  }
</style>
