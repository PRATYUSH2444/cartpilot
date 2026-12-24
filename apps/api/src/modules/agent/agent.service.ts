import { AiOrchestratorService } from '../ai/ai-orchestrator.service.js';
import { ToolExecutionRecord } from './tools/tool-sandbox.js';
import { ChatCardType } from '../chat/chat-message.model.js';

export interface AgentTurnResult {
  content: string;
  toolCalls: ToolExecutionRecord[];
  cardType?: ChatCardType;
  cardData?: Record<string, any>;
}

/**
 * Grounded single-call orchestrator wrapper.
 * Replaces multi-turn free-form agent loops with strictly grounded 6-layer intent execution.
 */
export class AgentService {
  public static async runTurn(
    userId: string,
    userText: string,
    _history: Array<{ sender: 'USER' | 'AGENT' | 'SYSTEM'; content: string }> = []
  ): Promise<AgentTurnResult> {
    const result = await AiOrchestratorService.processUserMessage({
      userId,
      text: userText,
    });

    return {
      content: result.content,
      toolCalls: (result.toolCalls || []).map((tc) => ({
        toolName: tc.toolName,
        arguments: tc.arguments,
        result: tc.result,
        durationMs: 0,
      })),
      cardType: result.cardType,
      cardData: result.cardData,
    };
  }
}
