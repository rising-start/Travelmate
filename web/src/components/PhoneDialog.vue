<template>
  <div
    v-if="ui.phoneDialog"
    class="modal-backdrop"
    @click.self="ui.closePhoneDialog()"
  >
    <div class="phone-dialog" role="dialog" aria-modal="true">
      <div class="phone-dialog-header">
        <h3>联系电话</h3>
        <button
          class="phone-dialog-close"
          aria-label="关闭"
          @click="ui.closePhoneDialog()"
        >
          ✕
        </button>
      </div>
      <p v-if="ui.phoneDialog.name" class="phone-dialog-name">
        {{ ui.phoneDialog.name }}
      </p>
      <div class="phone-dialog-number">{{ ui.phoneDialog.tel }}</div>
      <div class="phone-dialog-actions">
        <a
          class="phone-dialog-call"
          :href="`tel:${ui.phoneDialog.tel}`"
          @click="ui.closePhoneDialog()"
        >
          📞 拨打电话
        </a>
        <button class="phone-dialog-cancel" @click="ui.closePhoneDialog()">
          关闭
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { useUiStore } from '../stores/ui';

const ui = useUiStore();
</script>
