/** PM2 app for STAGING only. Do not start this against email.avonixai.com. */
module.exports = {
  apps: [
    {
      name: "cadence-staging",
      cwd: "/var/www/cadence-staging",
      script: "node_modules/next/dist/bin/next",
      args: "start -H 127.0.0.1 -p 3021",
      instances: 1,
      exec_mode: "fork",
      max_memory_restart: "512M",
      exp_backoff_restart_delay: 200,
      env: {
        NODE_ENV: "production",
        PORT: "3021",
      },
    },
  ],
};
