<template>
  <div class="dropend my-2">
    <button
      ref="emojiToggle"
      class="btn btn-secondary btn-sm dropdown-toggle"
      type="button"
      data-bs-toggle="dropdown"
      data-bs-auto-close="outside"
      aria-expanded="false"
      data-cy="text-editor-emoji-dropdown"
    >
      <i class="bi bi-emoji-smile"></i>
    </button>
    <div class="dropdown-menu">
      <EmojiPicker
        v-if="loadPicker"
        set="native"
        theme="auto"
        recent="recent"
        @select="handleEmojiClick"
      />
    </div>
  </div>
  <div :class="placeholderIsSet ? 'form-floating' : ''">
    <textarea
      id="textarea"
      ref="ta"
      :value="modelValue"
      class="form-control mb-2"
      :placeholder="$attrs.placeholder as string"
      :style="$attrs.style as string"
      :rows="4"
      data-cy="text-editor-textarea"
      @input="onInput(($event.target as HTMLInputElement).value)"
    >
    </textarea>
    <label v-if="placeholderIsSet" for="textarea">{{
      $attrs.placeholder
    }}</label>
  </div>
</template>

<script setup lang="ts">
import { ref, useAttrs, computed, defineAsyncComponent } from "vue";
import { useEventListener } from "@vueuse/core";
import useAuth from "@/composables/useAuth";
import type { EmojiExt } from "vue3-emoji-picker";

const { getAuthData } = useAuth();

const emit = defineEmits(["update:modelValue", "change"]);

const props = defineProps<{ modelValue: string }>();
const attrs = useAttrs();

const placeholderIsSet = computed(() => {
  if (typeof attrs.placeholder == "string" && attrs.placeholder.length)
    return true;
  return false;
});

// Sanitize textarea from male boomer-speech
const onInput = (text: string) => {
  let sanitizedText = text;
  if (getAuthData.value.gender != "F")
    sanitizedText = text.replace(/hausfrau/gi, "Hausmann");

  emit("update:modelValue", sanitizedText);
  emit("change");
};

// Emoji Picker
const emojiToggle = ref<HTMLButtonElement | null>(null);
const loadPicker = ref(false);
useEventListener(emojiToggle, "show.bs.dropdown", () => {
  loadPicker.value = true;
});

const EmojiPicker = defineAsyncComponent(async () => {
  const [picker] = await Promise.all([
    import("vue3-emoji-picker"),
    import("vue3-emoji-picker/css"),
  ]);
  return picker.default;
});

const ta = ref<HTMLInputElement | null>(null);
const handleEmojiClick = (emoji: EmojiExt) => {
  if (!emoji.native || !ta.value) return;
  try {
    ta.value.focus();
    const newValue =
      props.modelValue.substring(0, ta.value.selectionStart ?? undefined) +
      emoji.native +
      props.modelValue.substring(ta.value.selectionEnd ?? 0);
    emit("update:modelValue", newValue);
  } catch (error) {
    console.log(error);
  }
};
</script>
