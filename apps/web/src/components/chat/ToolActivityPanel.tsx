import { CHAT_TOOL_NAMES } from "../../types/chat";
import type { ChatToolActivity, ChatToolStatus, ChatToolName } from "../../types/chat";
import { ChatIcon } from "./ChatIcon";

function latestForTool(activities: ChatToolActivity[], toolName: ChatToolName) {
  return [...activities].reverse().find((activity) => activity.toolName === toolName);
}

function statusLabel(status?: ChatToolStatus): string {
  if (status === "success") return "Complete";
  if (status === "failed") return "Failed";
  if (status === "running") return "Running";
  return "Not run";
}

export function ToolActivityPanel({ activities }: { activities: ChatToolActivity[] }) {
  const latestActivity = activities[activities.length - 1];

  return (
    <aside aria-labelledby="tool-activity-title" className="tool-activity-panel" id="tool-activity">
      <div className="tool-panel-header">
        <div>
          <div className="tool-panel-eyebrow">
            <span className="tool-panel-dot" /> MCP ACTIVITY
          </div>
          <h2 id="tool-activity-title">Tool activity</h2>
        </div>
        <span className={`tool-connection-state${activities.length > 0 ? " has-activity" : ""}`}>
          {activities.length > 0 ? "SESSION" : "NOT CONNECTED"}
        </span>
      </div>

      <div className="tool-activity-summary">
        <div className="tool-summary-icon">
          <ChatIcon name="sparkle" />
        </div>
        <div>
          <strong>{latestActivity ? latestActivity.toolName : "No tools called"}</strong>
          <span>
            {latestActivity ? statusLabel(latestActivity.status) : "Waiting for MCP integration"}
          </span>
        </div>
      </div>

      {latestActivity ? (
        <>
          <div className="tool-last-call">
            <div className="tool-detail">
              <span>Latest input</span>
              <p>{latestActivity.inputSummary}</p>
            </div>
            <div className="tool-detail">
              <span>Latest output</span>
              <p>{latestActivity.outputSummary}</p>
            </div>
            <div className="tool-duration">
              <ChatIcon name="clock" />
              <span>Duration</span>
              <strong>
                {latestActivity.durationMs === undefined ? "—" : `${latestActivity.durationMs} ms`}
              </strong>
            </div>
          </div>
          {activities.length > 1 && (
            <div className="tool-last-call">
              <div className="tool-detail">
                <span>Calls in this response</span>
                {activities.map((activity, index) => (
                  <p key={`${activity.toolName}-${index}`}>
                    {activity.toolName}: {activity.inputSummary} {"->"} {activity.outputSummary}
                  </p>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="tool-empty-detail">
          <div className="tool-detail">
            <span>Input summary</span>
            <p>No request has reached an MCP tool.</p>
          </div>
          <div className="tool-detail">
            <span>Output summary</span>
            <p>The MCP server is not connected. Tool calls have not been simulated.</p>
          </div>
          <div className="tool-duration">
            <ChatIcon name="clock" />
            <span>Duration</span>
            <strong>—</strong>
          </div>
        </div>
      )}

      <div className="tool-list-heading">
        AVAILABLE TOOL CONTRACTS <span>{CHAT_TOOL_NAMES.length}</span>
      </div>
      <ul className="tool-name-list">
        {CHAT_TOOL_NAMES.map((toolName) => {
          const activity = latestForTool(activities, toolName);
          return (
            <li className="tool-name-row" key={toolName}>
              <span
                className={`tool-status-indicator${activity ? ` status-${activity.status}` : ""}`}
              />
              <code>{toolName}</code>
              <span className={`tool-status-label${activity ? ` status-${activity.status}` : ""}`}>
                {statusLabel(activity?.status)}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="tool-safety-note">
        <ChatIcon name="shield" />
        <p>
          Orders require a preview and your explicit confirmation. No order action runs
          automatically.
        </p>
      </div>
    </aside>
  );
}
