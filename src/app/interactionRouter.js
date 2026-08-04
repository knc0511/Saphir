const { MessageFlags } = require("discord-api-types/v10");
const {
  isDevelopmentMode,
  logDevelopmentInteractionStart,
  logDevelopmentInteractionFinish,
  logDevelopmentInteractionError,
} = require("../console/consoleOutput");
const { getInteractionDiagnostics } = require("./runtimeDiagnostics");
const {
  handleTicketPanel,
  handleTicketStage2,
  handleTicketStage2Category,
  handleTicketStage2Confirm,
  handleTicketStage2NameModal,
  handleTicketStage3,
  handleTicketStage4,
  handleTicketStage5,
  handleTicketRoleMode,
  handleTicketStage5Confirm,
  handleTicketStage5Page,
  handleTicketCreate,
  handleTicketOpen,
  handleTicketClose,
  handleTicketReopen,
  handleTicketPanelSettings,
  handleTicketPanelEditSelect,
  handleTicketPanelEditorAction,
  handleTicketChoiceManagerSelect,
  handleTicketPanelRole,
  handleTicketPanelRolePage,
  handleTicketPanelRoleSync,
  handleTicketPanelRoleConfirm,
  handleTicketChoiceAddModal,
  handleTicketChoiceEditModal,
  handleTicketPanelTextModal,
  handleTicketPanelInternalModal,
  handleTicketPanelDecorateModal,
  handleTicketChoiceSelect,
} = require("../ticket/ticketCommands");

const commandHandlers = new Map([
  ["티켓활성화", handleTicketPanel],
  ["티켓패널설정", handleTicketPanelSettings],
]);

const componentHandlers = [
  ["ticket_stage2_select:", handleTicketStage2],
  ["ticket_stage2_category:", handleTicketStage2Category],
  ["ticket_stage2_confirm:", handleTicketStage2Confirm],
  ["ticket_stage3_category:", handleTicketStage3],
  ["ticket_stage4_channel:", handleTicketStage4],
  ["ticket_stage5_role:", handleTicketStage5],
  ["ticket_stage5_admin", handleTicketRoleMode],
  ["ticket_stage5_use", handleTicketRoleMode],
  ["ticket_stage5_confirm", handleTicketStage5Confirm],
  ["ticket_stage5_page:", handleTicketStage5Page],
  ["ticket_create", handleTicketCreate],
  ["ticket_open:", handleTicketOpen],
  ["ticket_choice_select", handleTicketChoiceSelect],
  ["ticket_close:", handleTicketClose],
  ["ticket_reopen:", handleTicketReopen],
  ["ticket_panel_edit_select", handleTicketPanelEditSelect],
  ["ticket_panel_edit_back", handleTicketPanelSettings],
  ["ticket_panel_choice_delete:", handleTicketPanelEditorAction],
  ["ticket_panel_choice_add:", handleTicketPanelEditorAction],
  ["ticket_panel_choice_edit:", handleTicketPanelEditorAction],
  ["ticket_panel_text:", handleTicketPanelEditorAction],
  ["ticket_panel_internal:", handleTicketPanelEditorAction],
  ["ticket_panel_internal_edit:", handleTicketPanelEditorAction],
  ["ticket_panel_internal_back:", handleTicketPanelEditorAction],
  ["ticket_panel_choices_select:", handleTicketChoiceManagerSelect],
  ["ticket_panel_roles:", handleTicketPanelEditorAction],
  ["ticket_panel_use_roles:", handleTicketPanelEditorAction],
  ["ticket_panel_role:", handleTicketPanelRole],
  ["ticket_panel_role_page:", handleTicketPanelRolePage],
  ["ticket_panel_role_sync:", handleTicketPanelRoleSync],
  ["ticket_panel_role_done:", handleTicketPanelRoleConfirm],
];

async function replyUnhandledInteraction(interaction) {
  if (interaction.replied || interaction.deferred) return;

  try {
    await interaction.reply({
      content: "처리되지 않은 상호작용입니다. 다시 시도해 주세요.",
      flags: MessageFlags.Ephemeral,
    });
  } catch (error) {
    if (error?.code !== 10062 && error?.code !== 40060) throw error;
  }
}

function isUnknownInteractionError(error) {
  return error?.code === 10062 || error?.rawError?.code === 10062;
}

async function acknowledgeInteraction(interaction) {
  if (interaction.replied || interaction.deferred) return true;

  const startedAt = Date.now();
  const receivedAge = Number.isFinite(interaction.createdTimestamp)
    ? startedAt - interaction.createdTimestamp
    : null;

  try {
    if (interaction.isChatInputCommand()) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    } else {
      await interaction.deferUpdate();
    }
    return true;
  } catch (error) {
    if (!isUnknownInteractionError(error)) throw error;

    const requestDuration = Date.now() - startedAt;
    const receivedAgeText = receivedAge == null ? "unknown" : `${receivedAge}ms`;
    const diagnostics = getInteractionDiagnostics(interaction);
    const gatewayPing = diagnostics.gatewayPing == null ? "unknown" : `${diagnostics.gatewayPing}ms`;
    const eventLoopMax = diagnostics.eventLoopMax == null ? "unknown" : `${diagnostics.eventLoopMax}ms`;
    const eventLoopP99 = diagnostics.eventLoopP99 == null ? "unknown" : `${diagnostics.eventLoopP99}ms`;
    console.warn(
      `interaction expired before acknowledgement (id=${interaction.id}, receivedAge=${receivedAgeText}, callbackDuration=${requestDuration}ms, gatewayPing=${gatewayPing}, eventLoopMax=${eventLoopMax}, eventLoopP99=${eventLoopP99})`,
    );
    return false;
  }
}

function createInteractionRouter() {
  return async function routeInteraction(interaction) {
    const devMode = isDevelopmentMode();
    const modalOpeningButtonPrefixes = ["ticket_stage2_confirm:", "ticket_panel_choice_add:", "ticket_panel_choice_edit:", "ticket_panel_text:", "ticket_panel_internal:", "ticket_panel_internal_edit:"];

    try {
      if (interaction.isChatInputCommand()) {
        const handler = commandHandlers.get(interaction.commandName);
        if (!handler) {
          await replyUnhandledInteraction(interaction);
          if (devMode) logDevelopmentInteractionFinish(interaction, "unhandled-command");
          return;
        }

        if (!(await acknowledgeInteraction(interaction))) return;
        if (devMode) logDevelopmentInteractionStart(interaction);
        const result = await handler(interaction);
        if (devMode) logDevelopmentInteractionFinish(interaction, `command:${interaction.commandName}`);
        return result;
      }

      if (interaction.isModalSubmit()) {
        const handlerEntry = [
          ["ticket_stage2_name_modal:", handleTicketStage2NameModal],
          ["ticket_choice_add_modal:", handleTicketChoiceAddModal],
          ["ticket_choice_edit_modal:", handleTicketChoiceEditModal],
          ["ticket_panel_text_modal:", handleTicketPanelTextModal],
          ["ticket_panel_internal_modal:", handleTicketPanelInternalModal],
        ].find(([prefix]) => interaction.customId.startsWith(prefix));

        if (!handlerEntry) {
          await replyUnhandledInteraction(interaction);
          if (devMode) logDevelopmentInteractionFinish(interaction, "unhandled-modal");
          return;
        }

        if (!(await acknowledgeInteraction(interaction))) return;
        if (devMode) logDevelopmentInteractionStart(interaction);
        const result = await handlerEntry[1](interaction);
        if (devMode) logDevelopmentInteractionFinish(interaction, `modal:${handlerEntry[0]}`);
        return result;
      }

      if (interaction.isStringSelectMenu() || interaction.isChannelSelectMenu() || interaction.isButton()) {
        const handlerEntry = componentHandlers.find(([prefix]) =>
          prefix.endsWith(":") ? interaction.customId.startsWith(prefix) : interaction.customId === prefix,
        );

        if (!handlerEntry) {
          await replyUnhandledInteraction(interaction);
          if (devMode) logDevelopmentInteractionFinish(interaction, "unhandled-component");
          return;
        }

        const shouldSkipAcknowledge =
          interaction.isButton() && modalOpeningButtonPrefixes.some((prefix) => interaction.customId.startsWith(prefix));

        if (shouldSkipAcknowledge) {
          if (devMode) logDevelopmentInteractionStart(interaction);
          const result = await handlerEntry[1](interaction);
          if (devMode) logDevelopmentInteractionFinish(interaction, `component:${handlerEntry[0]}`);
          return result;
        }

        if (!(await acknowledgeInteraction(interaction))) return;
        if (devMode) logDevelopmentInteractionStart(interaction);
        const result = await handlerEntry[1](interaction);
        if (devMode) logDevelopmentInteractionFinish(interaction, `component:${handlerEntry[0]}`);
        return result;
      }

      await replyUnhandledInteraction(interaction);
      if (devMode) logDevelopmentInteractionFinish(interaction, "unhandled-interaction");
    } catch (error) {
      if (devMode) logDevelopmentInteractionError(interaction, error);
      throw error;
    }
  };
}

module.exports = { acknowledgeInteraction, createInteractionRouter, isUnknownInteractionError };
