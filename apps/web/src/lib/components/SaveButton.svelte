<script lang="ts">
  import Button from "./Button.svelte";

  interface Props {
    file: File;
    /** The name that the sender gave it. The browser makes it safe before it uses it. */
    name: string;
  }

  const { file, name }: Props = $props();

  let url = "";

  function save(): void {
    url ||= URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
  }

  // The browser reads from the address for as long as it's saving, so it's kept until this leaves the page.
  $effect(() => () => URL.revokeObjectURL(url));
</script>

<Button onclick={save} aria-label="Save {name}">Save</Button>
