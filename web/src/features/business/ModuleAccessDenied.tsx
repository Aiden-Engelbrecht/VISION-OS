import { Link } from 'react-router-dom';
import { Button, PageHeader } from '../../components/ui';

export function ModuleAccessDenied({
  moduleName,
}: {
  moduleName: string;
}) {
  return (
    <section className="stack stack-6">
      <PageHeader
        title="Access unavailable"
        description={`Your account does not have permission to open ${moduleName}.`}
      />

      <div>
        <Link to="/dashboard">
          <Button variant="primary">Return to dashboard</Button>
        </Link>
      </div>
    </section>
  );
}
