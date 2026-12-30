<script lang="ts">
  import { signIn, type APIFailure } from "../lib/api";
  import Button from "../lib/components/Button.svelte";
  import MainPanel from "../lib/components/MainPanel.svelte";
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
      <MainPanel title="Sign out" detail="You are signed in on this device.">
        <div><SignOutButton /></div>
      </MainPanel>
    {:else}
      <MainPanel title="Sign in" markPlace="top">
        <form onsubmit={submit}>
          <TextField label="Password" type="password" autocomplete="current-password" required bind:value={password} {error}>
            <Button type="submit" disabled={isSending}>Sign in</Button>
          </TextField>
        </form>
      </MainPanel>
    {/if}
  {/await}
</PageLayout>

<style>
  form,
  div {
    max-inline-size: 30rem;
    margin-block-start: auto;
  }
</style>
