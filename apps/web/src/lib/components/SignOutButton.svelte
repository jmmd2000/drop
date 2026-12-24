<script lang="ts">
  import { signOut } from "../api";
  import Button from "./Button.svelte";

  async function leave(): Promise<void> {
    await signOut();
    location.assign("/");
  }
</script>

<Button onclick={leave}>Sign out</Button>
