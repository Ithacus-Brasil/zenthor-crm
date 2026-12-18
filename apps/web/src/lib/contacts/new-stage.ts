type ContactStageOption = {
  id: string;
  system_kind: string | null;
};

export function selectNewContactStage<T extends ContactStageOption>(
  activeStages: readonly T[],
  requestedStage: string | string[] | undefined,
) {
  const requestedId = Array.isArray(requestedStage)
    ? requestedStage[0]
    : requestedStage;

  return (
    activeStages.find(
      (stage) =>
        stage.id === requestedId &&
        stage.system_kind !== 'won' &&
        stage.system_kind !== 'lost',
    ) ??
    activeStages.find((stage) => stage.system_kind === 'new_lead') ??
    null
  );
}
