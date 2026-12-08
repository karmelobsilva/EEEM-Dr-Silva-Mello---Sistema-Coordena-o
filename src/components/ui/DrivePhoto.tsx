import { useEffect, useState } from 'react';
import { fetchDriveImageBlobUrl } from '../../lib/google-drive';
import { getStudentInitials } from '../../lib/normalizers';

interface DrivePhotoProps {
  accessToken: string | null;
  driveFileId?: string;
  externalUrl?: string;
  studentName: string;
  className?: string;
  textClassName?: string;
}

export function DrivePhoto({
  accessToken,
  driveFileId,
  externalUrl,
  studentName,
  className = 'h-16 w-14 rounded-lg',
  textClassName = 'text-sm font-bold',
}: DrivePhotoProps) {
  const [resolvedSrc, setResolvedSrc] = useState<string>('');
  const [failed, setFailed] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    setFailed(false);

    async function resolve() {
      if (driveFileId && accessToken) {
        const blobUrl = await fetchDriveImageBlobUrl(accessToken, driveFileId);
        if (active && blobUrl) {
          setResolvedSrc(blobUrl);
          return;
        }
      }
      if (active) {
        setResolvedSrc(externalUrl || '');
      }
    }

    resolve();
    return () => {
      active = false;
    };
  }, [accessToken, driveFileId, externalUrl]);

  if (resolvedSrc && !failed) {
    return (
      <img
        src={resolvedSrc}
        alt={`Foto de ${studentName}`}
        onError={() => setFailed(true)}
        className={`object-cover border border-[#E2E8F0] bg-[#F1F5F9] ${className}`}
      />
    );
  }

  return (
    <div
      className={`flex items-center justify-center bg-[#1C2F57] text-white ${className}`}
      aria-label={studentName}
    >
      <span className={textClassName}>{getStudentInitials(studentName)}</span>
    </div>
  );
}
