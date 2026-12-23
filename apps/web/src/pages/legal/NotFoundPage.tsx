import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { EmptyState } from '../../components/ui';

export const NotFoundPage: React.FC = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--ink)] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <EmptyState
          icon={<Compass className="w-6 h-6" />}
          title="Page not found"
          description="The page you're looking for doesn't exist or may have moved."
          actionLabel="Go to Home"
          onAction={() => navigate('/', { replace: true })}
        />
      </div>
    </div>
  );
};
