package com.example.app.shared;

import com.example.app.modules.database.DatabaseSettingsService;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.boot.availability.ApplicationAvailability;
import org.springframework.boot.availability.ReadinessState;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HealthController {

  private final ApplicationAvailability availability;

  public HealthController(ApplicationAvailability availability) {
    this.availability = availability;
  }

  @GetMapping("/api/health")
  public ResponseEntity<Map<String, Object>> health(@RequestParam(required = false) UUID databaseSwitchId) {
    boolean ready = availability.getReadinessState() == ReadinessState.ACCEPTING_TRAFFIC;
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("status", ready ? "UP" : "STARTING");
    if (databaseSwitchId != null) body.put("databaseSwitch", DatabaseSettingsService.status(databaseSwitchId));
    return ResponseEntity.status(ready ? 200 : 503).body(body);
  }
}
