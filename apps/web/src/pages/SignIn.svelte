<script lang="ts">
  import { signIn, type APIFailure } from "../lib/api";
  import Button from "../lib/components/Button.svelte";
  import PageLayout from "../lib/components/PageLayout.svelte";
  import SignOutButton from "../lib/components/SignOutButton.svelte";
  import TextField from "../lib/components/TextField.svelte";
  import { whoAmIAtLoad } from "../lib/whoAmI";

  let password = $state("");
  let error = $state<string | null>(null);
  let isSending = $state(false);

  const MESSAGES: Partial<Record<APIFailure, string>> = {
    rateLimited: "Too many wrong passwords. Try again in 15 minutes.",
    wrongPassword: "Wrong password.",
  };

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    isSending = true;
    const result = await signIn(password);
    if (result.ok) {
      location.assign("/");
    } else {
      error = MESSAGES[result.failure] ?? "Sign-in failed. Try again.";
      isSending = false;
    }
  }
</script>

<PageLayout title="Sign in">
  {#await whoAmIAtLoad then { role }}
    {#if role === "owner"}
      <p>You are signed in.</p>
      <div><SignOutButton /></div>
    {:else}
      <form onsubmit={submit}>
        <TextField label="Password" type="password" autocomplete="current-password" required bind:value={password} {error} />
        <Button type="submit" disabled={isSending}>Sign in</Button>
      </form>
    {/if}
  {/await}
</PageLayout>

<style>
  form {
    display: grid;
    gap: var(--space-medium);
    justify-items: start;
  }

  form > :global(*) {
    inline-size: 100%;
    max-inline-size: 20rem;
  }
</style>
