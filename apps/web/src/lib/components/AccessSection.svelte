<script lang="ts">
  import type { InviteSummary } from "@drop/protocol/client";
  import { listInvites, revokeInvite } from "../api";
  import Button from "./Button.svelte";
  import CopyButton from "./CopyButton.svelte";
  import InviteForm from "./InviteForm.svelte";
  import InviteRow from "./InviteRow.svelte";
  import LoadFailure from "./LoadFailure.svelte";
  import SectionHeading from "./SectionHeading.svelte";
  import SignOutEverywhere from "./SignOutEverywhere.svelte";

  let invites = $state.raw<InviteSummary[] | null>(null);
  let hasFailed = $state(false);
  let newLink = $state<string | null>(null);

  async function refresh(): Promise<void> {
    const result = await listInvites();
    hasFailed = !result.ok;
    invites = result.ok ? result.data : null;
  }

  async function showNewInvite(link: string): Promise<void> {
    newLink = link;
    await refresh();
  }

  async function revoke(id: string): Promise<void> {
    await revokeInvite(id);
    await refresh();
  }

  void refresh();
</script>

<SectionHeading title="Invites" />
<div class="invites">
  {#if newLink}
    <section aria-label="New link">
      <div>
        <p class="link">{newLink}</p>
        <p class="quiet">This link is shown only once.</p>
      </div>
      <span>
        <CopyButton text={newLink} label="Copy link" />
        <Button variant="secondary" onclick={() => (newLink = null)}>New invite</Button>
      </span>
    </section>
  {:else if invites}
    <InviteForm oncreate={showNewInvite} />
  {/if}

  {#if hasFailed}
    <LoadFailure message="The invites can't be loaded." onretry={refresh} />
  {:else if invites?.length}
    <ul>
      {#each invites as invite (invite.id)}
        <InviteRow {invite} onrevoke={() => revoke(invite.id)} />
      {/each}
    </ul>
  {:else if invites}
    <p class="quiet">No invites yet.</p>
  {/if}
</div>
<SignOutEverywhere />

<style>
  .invites {
    display: grid;
    gap: 2rem;
    margin-block: 1.25rem auto;
    padding-block-end: 2.25rem;
  }

  section {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-medium) var(--space-large);
  }

  section > div {
    flex: 1 1 18rem;
  }

  span {
    display: flex;
    flex-wrap: wrap;
    gap: 0.625rem;
  }

  .link {
    font-weight: 500;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }

  .quiet {
    color: var(--colour-text-quiet);
  }

  ul {
    display: grid;
    gap: var(--space-medium);
    margin: 0;
    padding: 0;
    list-style: none;
  }
</style>
