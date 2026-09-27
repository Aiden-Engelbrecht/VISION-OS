import { Link } from 'react-router-dom';
import { PageHeader } from '../components/ui';
import { Button } from '../components/ui';

export function NotFound() {
  return (
    <section className="stack stack-6" style={{ padding: '40px 0' }}>
      <PageHeader
        title="Not found"
        description="The page you requested does not exist."
      />

      <div>
        <Link to="/dashboard">
          <Button variant="primary">Back to dashboard</Button>
        </Link>
      </div>
    </section>
  );
}
