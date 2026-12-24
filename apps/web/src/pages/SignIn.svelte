<script lang="ts">
  import { signIn, type APIFailure } from "../lib/api";
  import Button from "../lib/components/Button.svelte";
  import PageLayout from "../lib/components/PageLayout.svelte";
  import TextField from "../lib/components/TextField.svelte";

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
    const failure = await signIn(password);
    if (failure) {
      error = MESSAGES[failure] ?? "Sign-in failed. Try again.";
      isSending = false;
    } else {
      location.assign("/");
    }
  }
</script>

<PageLayout title="Sign in">
  <form onsubmit={submit}>
    <TextField label="Password" type="password" autocomplete="current-password" required bind:value={password} {error} />
    <Button type="submit" disabled={isSending}>Sign in</Button>
  </form>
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
