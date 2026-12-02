import React from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import CloseIcon from '@mui/icons-material/Close';
import ContentRow from './ContentRow';
import { useScreenSize } from '../hooks/useScreenSize';
import {
  FullScreenDialog,
  SheetCloseButton,
} from '../lib/styledcomponents/HelpStyledComponents';
import { YouTubeVideo } from '../lib/styledcomponents/YouTubeStyledComponents';

const OVERVIEW_VIDEO_ID = 'waIPMtdBhgE';

interface OverviewVideoDialogProps {
  open: boolean;
  onClose: () => void;
}

/**
 * The MicroCoach overview video, opened from Need help on the upload screens.
 * The Dialog unmounts its contents on close, so closing stops playback.
 */
export default function OverviewVideoDialog({ open, onClose }: OverviewVideoDialogProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const screenSize = useScreenSize();

  return (
    <FullScreenDialog
      open={open}
      onClose={onClose}
      aria-labelledby="overview-video-title"
      slotProps={{
        backdrop: { sx: { bgcolor: 'designSystem.background.scrim' } },
      }}
    >
      <SheetCloseButton aria-label={t('common.closeOverview')} onClick={onClose}>
        <CloseIcon sx={{ fontSize: 20 }} />
      </SheetCloseButton>
      {/* The upload page's column, so the heading and video line up with it. */}
      <ContentRow
        narrow
        screenSize={screenSize}
        sx={{
          display: 'flex',
          flexDirection: 'column',
          // Figma: heading ~80 under the header, video ~32 under the heading
          // and 64 clear of the bottom.
          gap: `${theme.sizing.space6}px`,
          pt: `${theme.sizing.space12}px`,
          pb: `${theme.sizing.space11}px`,
        }}
      >
        {/* Figma: Rubik 52/500 in selectedNavy, which is the h1 style. */}
        <Typography
          variant="h1"
          component="h2"
          id="overview-video-title"
          sx={{ color: 'designSystem.foreground.selectedNavy' }}
        >
          {t('common.overviewTitle')}
        </Typography>
        <YouTubeVideo
          src={`https://www.youtube.com/embed/${OVERVIEW_VIDEO_ID}`}
          title={t('common.overviewTitle')}
          allow="encrypted-media"
          allowFullScreen
        />
      </ContentRow>
    </FullScreenDialog>
  );
}
