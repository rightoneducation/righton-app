import React from 'react';
import { useTranslation } from 'react-i18next';
import { styled } from '@mui/material/styles';
import Fab from '@mui/material/Fab';
import HelpIcon from '@mui/icons-material/Help';
import OverviewVideoDialog from './OverviewVideoDialog';

const HelpFab = styled(Fab)(({ theme }) => ({
  position: 'fixed',
  bottom: theme.sizing.space6,
  right: theme.sizing.space5,
  zIndex: theme.zIndex.fab,
  gap: theme.sizing.space1,
  paddingLeft: theme.sizing.space4,
  paddingRight: theme.sizing.space4,
  backgroundColor: theme.palette.designSystem.surface.skyBlue,
  color: theme.palette.designSystem.surface.atlanticNavy,
  ...theme.typography.buttonLabel,
  textTransform: 'none',
  '&:hover': {
    backgroundColor: theme.palette.designSystem.foreground.lightBlue,
  },
}));

export default function NeedHelpButton() {
  const { t } = useTranslation();
  const [isOverviewOpen, setIsOverviewOpen] = React.useState(false);

  return (
    <>
      <HelpFab variant="extended" onClick={() => setIsOverviewOpen(true)}>
        {t('common.needHelp')}
        <HelpIcon fontSize="small" />
      </HelpFab>
      <OverviewVideoDialog
        open={isOverviewOpen}
        onClose={() => setIsOverviewOpen(false)}
      />
    </>
  );
}
