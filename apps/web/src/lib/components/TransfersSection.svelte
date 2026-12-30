<script lang="ts">
  import { transferControls } from "../transferControls.svelte";
  import LimitsForm from "./LimitsForm.svelte";
  import LoadFailure from "./LoadFailure.svelte";
  import SectionHeading from "./SectionHeading.svelte";
  import Switch from "./Switch.svelte";

  let hasPauseFailed = $state(false);

  async function pause(isPaused: boolean): Promise<void> {
    hasPauseFailed = !(await transferControls.setPaused(isPaused));
  }
</script>

<SectionHeading title="Transfers" isNamedAbove>
  {#if transferControls.status}
    <Switch label="Pause new transfers" isOn={transferControls.status.isPaused} onchange={pause} />
  {/if}
</SectionHeading>
{#if hasPauseFailed}
  <p role="alert">That wasn't saved. Try again.</p>
{/if}
<div>
  {#if transferControls.status}
    <LimitsForm status={transferControls.status} />
  {:else if transferControls.hasLoadFailed}
    <LoadFailure message="The settings can't be loaded." onretry={() => transferControls.refresh()} />
  {/if}
</div>

<style>
  div {
    margin-block-start: 1.25rem;
  }

  p {
    color: var(--colour-error);
  }
</style>
