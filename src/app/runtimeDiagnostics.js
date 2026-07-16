const { monitorEventLoopDelay } = require("node:perf_hooks");

const eventLoopDelay = monitorEventLoopDelay({ resolution: 20 });
eventLoopDelay.enable();

function nanosecondsToMilliseconds(value) {
  return Number.isFinite(value) ? value / 1e6 : null;
}

function getInteractionDiagnostics(interaction) {
  const gatewayPing = interaction.client?.ws?.ping;
  const eventLoopMax = nanosecondsToMilliseconds(eventLoopDelay.max);
  const eventLoopP99 = nanosecondsToMilliseconds(eventLoopDelay.percentile(99));

  eventLoopDelay.reset();

  return {
    gatewayPing: Number.isFinite(gatewayPing) && gatewayPing >= 0 ? Math.round(gatewayPing) : null,
    eventLoopMax: eventLoopMax == null ? null : Math.round(eventLoopMax),
    eventLoopP99: eventLoopP99 == null ? null : Math.round(eventLoopP99),
  };
}

module.exports = { getInteractionDiagnostics };
