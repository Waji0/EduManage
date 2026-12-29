import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'EduManage — School Management System',
    short_name: 'EduManage',
    description:
      'Mobile-first K-12 School Management System for Parents, Teachers, Accountants, and School Administrators.',
    start_url: '/login',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#1d4ed8',
    orientation: 'portrait-primary',
    categories: ['education', 'productivity'],
  };
}
