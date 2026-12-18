export type TemplateValues = {
  name?: string | null;
  model?: string | null;
  seller_name?: string | null;
  store_name?: string | null;
  time?: string | null;
};

export type TemplatePreviewSegment = {
  text: string;
  unresolvedVariable?: string;
};

export type TemplateRenderResult = {
  text: string;
  unresolvedVariables: string[];
  previewSegments: TemplatePreviewSegment[];
};

export function renderTemplate(
  body: string,
  values: TemplateValues = {},
): TemplateRenderResult {
  const resolvedValues: Record<string, string> = {
    name: values.name?.trim().split(/\s+/)[0] ?? '',
    model: values.model?.trim() ?? '',
    seller_name: values.seller_name?.trim() ?? '',
    store_name: values.store_name?.trim() ?? '',
    time: values.time?.trim() ?? '',
  };
  const unresolvedVariables = new Set<string>();
  const previewSegments: TemplatePreviewSegment[] = [];
  let text = '';
  let previousEnd = 0;

  for (const match of body.matchAll(/\{([^{}]+)\}/g)) {
    const raw = match[0];
    const variable = match[1] ?? '';
    const start = match.index ?? 0;
    const before = body.slice(previousEnd, start);
    if (before) {
      text += before;
      previewSegments.push({ text: before });
    }

    if (!Object.prototype.hasOwnProperty.call(resolvedValues, variable)) {
      text += raw;
      previewSegments.push({ text: raw });
    } else if (resolvedValues[variable]) {
      text += resolvedValues[variable]!;
      previewSegments.push({ text: resolvedValues[variable]! });
    } else {
      unresolvedVariables.add(variable);
      previewSegments.push({
        text: raw,
        unresolvedVariable: variable,
      });
    }
    previousEnd = start + raw.length;
  }

  const remainder = body.slice(previousEnd);
  if (remainder) {
    text += remainder;
    previewSegments.push({ text: remainder });
  }

  return {
    text,
    unresolvedVariables: [...unresolvedVariables],
    previewSegments,
  };
}

export function formatVisitTime(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const hour = parts.find((part) => part.type === 'hour')?.value ?? '00';
  const minute = parts.find((part) => part.type === 'minute')?.value ?? '00';

  return `${Number(hour)}h${minute === '00' ? '' : minute}`;
}

export function collapseQuickReplySpaces(value: string): string {
  return value.replace(/ {2,}/g, ' ');
}
