package com.example.app;

import com.example.app.modules.database.DatabaseSettingsStore;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.session.SessionAutoConfiguration;
import org.springframework.context.ConfigurableApplicationContext;

@SpringBootApplication(exclude = SessionAutoConfiguration.class)
public class Application {

  public static void main(String[] args) {
    start(args, null);
  }

  public static ConfigurableApplicationContext start(String[] args, DatabaseSettingsStore.Snapshot pending) {
    SpringApplication app = new SpringApplication(Application.class);
    app.addInitializers(context -> DatabaseSettingsStore.apply(context.getEnvironment(), pending));
    return app.run(args);
  }
}
