package com.example.app.modules.database;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@RestController
@RequestMapping("/api/admin/database")
public class DatabaseSettingsController {

  static final String ACTIVATION = DatabaseSettingsController.class.getName() + ".activation";

  private final DatabaseSettingsService service;

  public DatabaseSettingsController(DatabaseSettingsService service) {
    this.service = service;
  }

  @GetMapping
  @PreAuthorize("hasAuthority('database:manage')")
  public DatabaseSettingsService.View view() {
    return service.view();
  }

  @PostMapping("/test")
  @PreAuthorize("hasAuthority('database:manage')")
  public DatabaseSettingsService.TestResult test(@Valid @RequestBody DatabaseSettingsService.Input input) {
    return service.test(input);
  }

  @PostMapping("/activate")
  @PreAuthorize("hasAuthority('database:manage')")
  public ResponseEntity<Map<String, UUID>> activate(
    @Valid @RequestBody DatabaseSettingsService.Input input, HttpServletRequest request
  ) {
    var activation = service.prepare(input);
    request.setAttribute(ACTIVATION, activation);
    return ResponseEntity.accepted().body(Map.of("id", activation.id()));
  }
}

@Configuration(proxyBeanMethods = false)
class DatabaseSwitchCompletion implements WebMvcConfigurer {

  @Override
  public void addInterceptors(InterceptorRegistry registry) {
    registry.addInterceptor(new HandlerInterceptor() {
      @Override
      public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception error) {
        if (!(request.getAttribute(DatabaseSettingsController.ACTIVATION) instanceof DatabaseSettingsService.Activation activation)) {
          return;
        }
        if (error == null && response.getStatus() == HttpServletResponse.SC_ACCEPTED) {
          DatabaseSettingsService.start(activation);
        } else {
          DatabaseSettingsService.cancel(activation);
        }
      }
    }).addPathPatterns("/api/admin/database/activate");
  }
}
