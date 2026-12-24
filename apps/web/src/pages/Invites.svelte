<script lang="ts">
  import type { InviteSummary } from "@drop/protocol/client";
  import { listInvites, revokeInvite } from "../lib/api";
  import CopyButton from "../lib/components/CopyButton.svelte";
  import InviteForm from "../lib/components/InviteForm.svelte";
  import InviteRow from "../lib/components/InviteRow.svelte";
  import PageLayout from "../lib/components/PageLayout.svelte";
  import { whoAmIAtLoad } from "../lib/whoAmI";

  let isOwner = $state<boolean | null>(null);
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

  void whoAmIAtLoad.then(async ({ role }) => {
    isOwner = role === "owner";
    if (isOwner) await refresh();
  });
</script>

<PageLayout title="Invites">
  {#if isOwner === false}
    <p><a href="/sign-in">Sign in</a> to manage invites.</p>
  {:else if hasFailed}
    <p role="alert">The invites can't be loaded. Reload the page.</p>
  {:else if invites}
    <InviteForm oncreate={showNewInvite} />

    {#if newLink}
      <section aria-label="New link">
        <h2>Link</h2>
        <p class="link">{newLink}</p>
        <CopyButton text={newLink} />
        <p>This link is shown only once.</p>
      </section>
    {/if}

    {#if invites.length > 0}
      <ul>
        {#each invites as invite (invite.id)}
          <InviteRow {invite} onrevoke={() => revoke(invite.id)} />
        {/each}
      </ul>
    {/if}
  {/if}
</PageLayout>

<style>
  section {
    display: grid;
    gap: var(--space-small);
    justify-items: start;
    padding: var(--space-medium);
    border-radius: var(--radius);
    background: var(--colour-surface);
  }

  .link {
    overflow-wrap: anywhere;
  }

  ul {
    display: grid;
    gap: var(--space-medium);
    margin: 0;
    padding: 0;
    list-style: none;
  }
</style>
