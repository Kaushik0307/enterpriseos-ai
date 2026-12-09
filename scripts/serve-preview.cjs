const { publicPreview } = require('../server');

publicPreview({ practice: process.env.ENTERPRISEOS_PUBLIC_PRACTICE === '1' }).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
