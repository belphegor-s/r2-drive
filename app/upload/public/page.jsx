import { Suspense } from 'react';
import DrivePage from '@/app/components/drive/DrivePage';
import Loader from '@/app/components/Loader';

export default function PublicDrivePage() {
  return (
    <Suspense fallback={<Loader />}>
      <DrivePage scope="public" />
    </Suspense>
  );
}
