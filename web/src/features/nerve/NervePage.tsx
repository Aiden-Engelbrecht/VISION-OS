import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { PageHeader } from '../../components/ui/PageHeader';

import { useNerveQuery } from './useNerveQuery';
import { nerveSettingsSchema } from '../../lib/nerveApi';

import { FrameworksTab } from './FrameworksTab';
import { AskTab } from './AskTab';
import { SettingsTab } from './SettingsTab';

import './nerve.css';

type Props = {
  businessId: number;
  currentUserId: number;
  permissions: string[];
};

type Tab = 'frameworks' | 'ask' | 'settings';

export default function NervePage({
  businessId,
  currentUserId,
  permissions,
}: Props) {
  const [tab, setTab] = useState<Tab>('frameworks');
  const navigate = useNavigate();

  const settings = useNerveQuery('/settings', nerveSettingsSchema);

  const canRead = permissions.includes('nerve.read');
  const canChat = permissions.includes('nerve.chat');
  const canBrief = permissions.includes('nerve.insights');

  const aiEnabled = settings.data?.enabled === true;

  if (!canRead) {
    return (
      <section className="nerve">
        <PageHeader
          title="THE NERVE"
          description="Compliance intelligence and business analysis."
        />
        <p className="nerve__notice" role="alert">
          Your account does not have permission to open this module.
        </p>
      </section>
    );
  }

  const tabs: Array<{
    value: Tab;
    label: string;
    visible: boolean;
  }> = [
    { value: 'frameworks', label: 'Frameworks', visible: true },
    { value: 'ask', label: 'Ask', visible: canChat },
    { value: 'settings', label: 'Settings', visible: true },
  ];

  return (
    <section className="nerve" key={`${businessId}:${currentUserId}`}>
      <PageHeader
        title="THE NERVE"
        description="Understand where your business stands on compliance."
      />

      <nav className="nerve__tabs" aria-label="THE NERVE sections">
        {tabs
          .filter((t) => t.visible)
          .map((t) => (
            <button
              key={t.value}
              type="button"
              className={
                tab === t.value
                  ? 'nerve__tab is-active'
                  : 'nerve__tab'
              }
              aria-pressed={tab === t.value}
              onClick={() => setTab(t.value)}
            >
              {t.label}
            </button>
          ))}
      </nav>

      <div className="nerve__content">
        {tab === 'frameworks' && (
          <FrameworksTab
            permissions={permissions}
            onRecordAssessment={(frameworkId, requirementId) => {
              navigate(
                `/compliance/frameworks/${frameworkId}/requirements/${requirementId}`,
              );
            }}
          />
        )}

        {tab === 'ask' && (
          <AskTab
            canChat={canChat}
            canBrief={canBrief}
            aiEnabled={aiEnabled}
          />
        )}

        {tab === 'settings' && (
          <SettingsTab permissions={permissions} />
        )}
      </div>
    </section>
  );
}