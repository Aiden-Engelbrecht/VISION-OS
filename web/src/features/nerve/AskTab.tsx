import { AiConversation } from './AiConversation';

export function AskTab({
  canChat,
  canBrief,
  aiEnabled,
}: {
  canChat: boolean;
  canBrief: boolean;
  aiEnabled: boolean;
}) {
  if (!canChat) {
    return (
      <div className="nerve-ask">
        <p className="nerve-ask__notice">
          You do not have permission to use the AI assistant.
        </p>
      </div>
    );
  }

  return (
    <div className="nerve-ask">
      <AiConversation
        enabled={aiEnabled}
        canBrief={canBrief}
      />
    </div>
  );
}