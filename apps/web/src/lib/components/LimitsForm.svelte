<script lang="ts">
  import { DEFAULT_LIMITS, type TransferLimits, type TransferStatus } from "@drop/protocol/client";
  import { findLimitProblems, rangeOf } from "../limitProblems";
  import { transferControls } from "../transferControls.svelte";
  import Button from "./Button.svelte";
  import Icon from "./Icon.svelte";
  import NumberField from "./NumberField.svelte";

  interface Props {
    status: TransferStatus;
  }

  const { status }: Props = $props();

  const FIELDS: { name: keyof TransferLimits; label: string; unit: string }[] = [
    { name: "sendCodeMinutes", label: "Code to send files expires after", unit: "minutes" },
    { name: "receiveCodeMinutes", label: "Code to receive files expires after", unit: "minutes" },
    { name: "maxGBPerTransfer", label: "Size limit per transfer", unit: "GB" },
    { name: "maxMBPerSecond", label: "Speed limit per transfer", unit: "MB/s" },
    { name: "maxGBPerDayPerAddress", label: "Daily limit per IP address", unit: "GB" },
    { name: "maxGBPerDay", label: "Daily limit for everyone", unit: "GB" },
  ];

  // svelte-ignore state_referenced_locally
  let limits = $state({ ...status.limits });
  let problems = $state.raw<ReturnType<typeof findLimitProblems>>({});
  let outcome = $state<"saved" | "failed" | null>(null);

  const defaults = $derived({ ...DEFAULT_LIMITS, maxMBPerSecond: Math.min(DEFAULT_LIMITS.maxMBPerSecond, status.highestMBPerSecond) });
  const isChanged = $derived(FIELDS.some(({ name }) => limits[name] !== defaults[name]));

  async function save(): Promise<void> {
    outcome = null;
    problems = findLimitProblems(limits, status.highestMBPerSecond);
    if (Object.keys(problems).length > 0) return;
    outcome = (await transferControls.setLimits({ ...limits })) ? "saved" : "failed";
  }

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    await save();
  }

  async function reset(): Promise<void> {
    limits = { ...defaults };
    await save();
  }
</script>

<form novalidate onsubmit={submit} oninput={() => (outcome = null)}>
  {#each FIELDS as { name, label, unit } (name)}
    <NumberField isRow {label} {unit} bind:value={limits[name]} {...rangeOf(name, status.highestMBPerSecond)} error={problems[name]} />
  {/each}
  <div>
    <Button type="submit">Save</Button>
    {#if isChanged}
      <Button variant="secondary" onclick={reset}>Reset to defaults</Button>
    {/if}
    <p role="status">
      {#if outcome === "saved"}<Icon name="check" isDrawn />Saved{/if}
    </p>
    <p role="alert">{outcome === "failed" ? "Not saved. Check your connection and try again." : ""}</p>
  </div>
</form>

<style>
  form {
    display: grid;
    gap: 0.75rem;
  }

  div {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.625rem;
    margin-block-start: var(--space-medium);
  }

  p {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    color: var(--colour-link);
    font-weight: 600;

    &:empty {
      display: none;
    }
  }

  [role="alert"] {
    color: var(--colour-error);
    font-weight: 400;
  }
</style>
