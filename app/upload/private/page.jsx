import { Suspense } from 'react';
import DrivePage from '@/app/components/drive/DrivePage';
import Loader from '@/app/components/Loader';

export default function PrivateDrivePage() {
  return (
    <Suspense fallback={<Loader />}>
      <DrivePage scope="private" />
    </Suspense>
  );
}
