import {
  resolveQuickReply,
  type QuickReplyContext,
} from '@/lib/conversations/quick-replies';

type QuickReplyPreviewProps = {
  body: string;
  context: QuickReplyContext;
  className?: string;
};

export function QuickReplyPreview({
  body,
  context,
  className,
}: QuickReplyPreviewProps) {
  const resolution = resolveQuickReply(body, context);

  return (
    <div className={className}>
      <p className="line-clamp-2 whitespace-pre-wrap break-words text-size-caption leading-message text-texto2">
        {resolution.previewSegments.map((segment, index) =>
          segment.unresolvedVariable ? (
            <span
              className="rounded-sm bg-atencao/10 px-0.5 text-atencao"
              key={`${segment.unresolvedVariable}-${index}`}
            >
              {segment.text}
            </span>
          ) : (
            <span key={index}>{segment.text}</span>
          ),
        )}
      </p>
      {resolution.unresolvedVariables.length > 0 ? (
        <p className="mt-1 text-size-caption leading-compact text-atencao">
          {resolution.unresolvedVariables
            .map((variable) => `Sem valor para {${variable}}`)
            .join(' · ')}
        </p>
      ) : null}
    </div>
  );
}
