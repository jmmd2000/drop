<script lang="ts">
  import { takeSecretFromAddress } from "../lib/addressSecret";
  import { openInvite, type APIFailure } from "../lib/api";
  import PageLayout from "../lib/components/PageLayout.svelte";

  let failure = $state<APIFailure | null>(null);

  const MESSAGES: Partial<Record<APIFailure, string>> = {
    inviteExpired: "This invite has run out. Ask for a new one.",
    inviteRevoked: "This invite has been ended. Ask for a new one.",
    notFound: "This invite link isn't right. Check that you have all of it.",
    rateLimited: "Too many tries. Wait 15 minutes, then open the link again.",
  };

  async function open(): Promise<void> {
    const secret = takeSecretFromAddress();
    const result = secret ? await openInvite(secret) : { ok: false as const, failure: "notFound" as const };
    if (result.ok) {
      location.replace("/");
    } else {
      failure = result.failure;
    }
  }

  void open();
</script>

<PageLayout title="Invite">
  {#if failure}
    <p role="alert">{MESSAGES[failure] ?? "The invite can't be opened right now. Try the link again."}</p>
  {:else}
    <p role="status">Opening</p>
  {/if}
</PageLayout>
