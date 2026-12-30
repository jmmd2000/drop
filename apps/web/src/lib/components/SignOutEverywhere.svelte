<script lang="ts">
  import { tick } from "svelte";
  import { signOutEverywhere } from "../api";
  import Button from "./Button.svelte";
  import Confirmation from "./Confirmation.svelte";
  import SectionHeading from "./SectionHeading.svelte";

  let section = $state<HTMLElement>();
  let isAsking = $state(false);
  let hasFailed = $state(false);

  async function leave(): Promise<void> {
    const result = await signOutEverywhere();
    if (result.ok) location.assign("/");
    else hasFailed = true;
  }

  async function cancel(): Promise<void> {
    isAsking = false;
    hasFailed = false;
    await tick();
    section?.querySelector("button")?.focus();
  }
</script>

<section bind:this={section} aria-label="Sign-ins">
  {#if isAsking}
    <Confirmation question="This signs out every browser and terminal, including this one." action="Sign out everywhere" onconfirm={leave} oncancel={cancel} />
  {:else}
    <SectionHeading title="Sign-ins">
      <Button variant="secondary" onclick={() => (isAsking = true)}>Sign out everywhere</Button>
    </SectionHeading>
  {/if}
  {#if hasFailed}
    <p role="alert">Nobody was signed out. Try again.</p>
  {/if}
</section>

<style>
  p {
    margin-block-start: var(--space-small);
    color: var(--colour-error);
  }
</style>
